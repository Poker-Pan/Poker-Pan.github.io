const messages = {
  en: {
    disconnected: 'Statistics not connected',
    loading: 'Loading visitor statistics…',
    ready: '',
    unavailable: 'Statistics temporarily unavailable'
  },
  zh: {
    disconnected: '统计待接入',
    loading: '正在读取访问统计…',
    ready: '',
    unavailable: '统计暂时不可用'
  }
};

function endpointOrigin(endpoint) {
  if (!endpoint) return null;
  try {
    const url = new URL(endpoint);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.username || url.password || (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))) return null;
    if (url.search || url.hash || !['', '/'].includes(url.pathname)) return null;
    return url.origin;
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
  const origin = endpointOrigin(endpoint);
  if (privacyNote) privacyNote.hidden = !origin;
  let phase = origin ? 'ready' : 'disconnected';
  let counts = null;
  let entered = recordOnMount || root.dataset.welcome === 'complete';
  let pending = null;
  let controller = null;
  let disposed = false;

  function render() {
    if (disposed) return;
    const language = (root.lang || '').startsWith('zh') ? 'zh' : 'en';
    const number = new Intl.NumberFormat(language === 'zh' ? 'zh-CN' : 'en');
    totalNode.textContent = counts ? number.format(counts.total) : '—';
    todayNode.textContent = counts ? number.format(counts.today) : '—';
    statusNode.textContent = messages[language][phase];
    if (countsRegion) countsRegion.hidden = !origin || !entered;
  }

  async function requestStatistics(path, method) {
    const activeController = new AbortController();
    controller = activeController;
    const timeout = setTimeout(() => activeController.abort(), timeoutMs);
    try {
      const response = await fetchImpl(new URL(path, origin).href, {
        method,
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        signal: activeController.signal
      });
      if (!response.ok) throw new Error('Visitor counter request failed.');
      const value = await response.json();
      if (!validateStatistics(value)) throw new Error('Visitor counter returned invalid statistics.');
      return value;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function loadStatistics() {
    try {
      return await requestStatistics('/visit', 'POST');
    } catch (error) {
      if (disposed) throw error;
      return requestStatistics('/stats', 'GET');
    }
  }

  function recordVisit() {
    if (disposed || !entered || !origin || typeof fetchImpl !== 'function') {
      render();
      return Promise.resolve(null);
    }
    if (pending) return pending;
    phase = 'loading';
    render();
    pending = (async () => {
      try {
        const value = await loadStatistics();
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
    if (documentRef && !documentRef.hidden && entered) void recordVisit();
  }
  root.addEventListener('academic:entered', onEntered);
  root.addEventListener('academic:languagechange', render);
  if (documentRef) documentRef.addEventListener('visibilitychange', onVisible);
  render();
  if (entered) void recordVisit();

  return {
    recordVisit,
    destroy() {
      disposed = true;
      if (controller) controller.abort();
      root.removeEventListener('academic:entered', onEntered);
      root.removeEventListener('academic:languagechange', render);
      if (documentRef) documentRef.removeEventListener('visibilitychange', onVisible);
    }
  };
}
