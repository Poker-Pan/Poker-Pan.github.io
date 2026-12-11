const messages = {
  en: {
    disconnected: 'Statistics not connected',
    loading: 'Loading visitor statistics…',
    ready: 'One count per IP per day · Beijing time',
    unavailable: 'Statistics temporarily unavailable'
  },
  zh: {
    disconnected: '统计待接入',
    loading: '正在读取访问统计…',
    ready: '每日同 IP 计一次 · 北京时间',
    unavailable: '统计暂时不可用'
  }
};

function endpointUrl(endpoint) {
  if (!endpoint) return null;
  try {
    const url = new URL(endpoint);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) return null;
    if (url.search || url.hash || !['', '/'].includes(url.pathname)) return null;
    return new URL('/visit', url).href;
  } catch {
    return null;
  }
}

export function validateStatistics(value) {
  return value && Number.isSafeInteger(value.total) && value.total >= 0 &&
    Number.isSafeInteger(value.today) && value.today >= 0 && value.today <= value.total &&
    typeof value.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.date) &&
    value.timeZone === 'Asia/Shanghai';
}

/** Attach visitor statistics and optionally record the visit on mount. */
export function mountVisitorCounter({
  root,
  endpoint = '',
  recordOnMount = false,
  fetchImpl = globalThis.fetch,
  documentRef = globalThis.document,
  timeoutMs = 8000
}) {
  if (!root) throw new Error('A homepage root element is required.');
  const totalNode = root.querySelector('[data-visitor-total]');
  const todayNode = root.querySelector('[data-visitor-today]');
  const statusNode = root.querySelector('[data-visitor-status]');
  if (!totalNode || !todayNode || !statusNode) throw new Error('Visitor counter markup is missing.');
  const countsRegion = root.querySelector('[data-visitor-counts]');
  const privacyNote = root.querySelector('[data-visitor-privacy]');
  const url = endpointUrl(endpoint);
  if (privacyNote) privacyNote.hidden = !url;
  let phase = url ? 'ready' : 'disconnected';
  let counts = null;
  let entered = recordOnMount || root.dataset.welcome === 'complete';
  let pending = null;
  let controller = null;
  let disposed = false;

  function render() {
    if (disposed) return;
    const language = root.lang?.startsWith('zh') ? 'zh' : 'en';
    const number = new Intl.NumberFormat(language === 'zh' ? 'zh-CN' : 'en');
    totalNode.textContent = counts ? number.format(counts.total) : '—';
    todayNode.textContent = counts ? number.format(counts.today) : '—';
    statusNode.textContent = messages[language][phase];
    if (countsRegion) countsRegion.hidden = !counts;
  }

  function recordVisit() {
    if (disposed || !entered || !url || typeof fetchImpl !== 'function') {
      render();
      return Promise.resolve(null);
    }
    if (pending) return pending;
    phase = 'loading';
    render();
    controller = new AbortController();
    const activeController = controller;
    const timeout = setTimeout(() => activeController.abort(), timeoutMs);
    pending = (async () => {
      try {
        const response = await fetchImpl(url, {
          method: 'POST',
          headers: { Accept: 'application/json' },
          mode: 'cors',
          credentials: 'omit',
          cache: 'no-store',
          signal: activeController.signal
        });
        if (!response.ok) throw new Error('Visitor counter request failed.');
        const value = await response.json();
        if (!validateStatistics(value)) throw new Error('Visitor counter returned invalid statistics.');
        if (disposed) return null;
        counts = value;
        phase = 'ready';
        render();
        return value;
      } catch {
        if (!disposed) {
          counts = null;
          phase = 'unavailable';
          render();
        }
        return null;
      } finally {
        clearTimeout(timeout);
      }
    })();
    const activeRequest = pending;
    activeRequest.finally(() => {
      if (pending === activeRequest) { pending = null; controller = null; }
    });
    return activeRequest;
  }

  function onEntered() {
    entered = true;
    void recordVisit();
  }
  function onVisible() {
    // Returning on a later day is a new visit; the server performs IP/day deduplication.
    if (!documentRef?.hidden && entered) void recordVisit();
  }
  root.addEventListener('academic:entered', onEntered);
  root.addEventListener('academic:languagechange', render);
  documentRef?.addEventListener('visibilitychange', onVisible);
  render();
  if (entered) void recordVisit();

  return {
    recordVisit,
    destroy() {
      disposed = true;
      controller?.abort();
      root.removeEventListener('academic:entered', onEntered);
      root.removeEventListener('academic:languagechange', render);
      documentRef?.removeEventListener('visibilitychange', onVisible);
    }
  };
}
