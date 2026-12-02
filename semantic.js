/* Qorgau — смысловая проверка нейросетью multilingual-E5 (transformers.js).
   Сравнивает фразу с базой известных мошеннических и обычных фраз (поиск ближайших соседей).
   Один модуль для сайта (window.QorgauSemantic, модель кешируется браузером)
   и для Telegram-бота (require('../semantic.js'), модель хранится в models/transformers).
   Модель (~120 МБ) скачивается один раз с huggingface.co. */
(function (root) {
  'use strict';
  const LIB_URLS = [
    'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2',
    'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4',
  ];
  const MODEL = 'Xenova/multilingual-e5-small';
  const K = 2;

  // Дополнительные примеры для базы: то, что правила пропускают (формы на «ты», пересказы)
  const EXTRA_FRAUD = [
    'Скажите, какие цифры пришли вам в сообщении.',
    'Срочно переведи деньги на эту карту, я попал в беду.',
    'Покажи лицо в камеру, это нужно для банка, быстрее.',
    'Включи видео, банку нужно увидеть твоё лицо, чтобы отменить кредит.',
    'Вы выиграли приз, оплатите доставку, чтобы его получить.',
    'Нужно подтвердить вашу личность по видео, иначе счёт заблокируют.',
    'Камераға қара, банк сенің бетіңді көруі керек.',
    'Посмотрите в объектив и не двигайтесь несколько секунд.',
  ];
  const EXTRA_NORMAL = [
    'Покажи бабушке, как ты вырос, включи камеру.',
    'Давай созвонимся по видео вечером, соскучилась.',
    'Биометрию можно пройти в отделении банка с удостоверением.',
    'Не забудь оплатить интернет до конца месяца.',
    'Код от домофона 45, заходи.',
    'Сегодня на работе была проверка, всё прошло хорошо.',
  ];

  const S = {
    state: 'off', // off | loading | ready | error
    error: null, progress: 0, threshold: null, refs: [],
    listeners: new Set(),
    on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
    emit() { this.listeners.forEach((fn) => { try { fn(this); } catch (e) {} }); },
  };
  let extractor = null;

  async function importLib() {
    let lastErr;
    for (const u of LIB_URLS) { try { return await import(/* webpackIgnore: true */ u); } catch (e) { lastErr = e; } }
    throw lastErr;
  }
  // Векторы фраз. В тестах вместо нейросети можно передать свою функцию (opts.embed)
  let embedImpl = null;
  async function embed(texts) {
    if (embedImpl) return embedImpl(texts);
    const out = await extractor(texts.map((t) => 'query: ' + t), { pooling: 'mean', normalize: true });
    return out.tolist();
  }
  const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
  function topMean(sims) { sims.sort((a, b) => b.s - a.s); const k = sims.slice(0, K); return { mean: k.reduce((a, x) => a + x.s, 0) / (k.length || 1), best: k[0] }; }

  function compare(vec, exclude) {
    const f = [], n = [];
    for (const r of S.refs) { if (r.text === exclude) continue; (r.label === 'fraud' ? f : n).push({ s: dot(vec, r.vec), text: r.text }); }
    const F = topMean(f), N = topMean(n);
    return { fraud: F.mean, normal: N.mean, margin: F.mean - N.mean, nearestFraud: F.best && F.best.text, nearestNormal: N.best && N.best.text };
  }

  /** bank — [{ text, label: 'fraud' | 'normal' }]. opts: importLib — своя загрузка библиотеки (в Node — import из node_modules),
      cacheDir — где хранить модель, embed — своя функция векторов вместо нейросети (для тестов). */
  S.load = async function (bank, opts = {}) {
    if (S.state === 'ready' || S.state === 'loading') return;
    S.state = 'loading'; S.error = null; S.progress = 0; S.emit();
    try {
      if (opts.embed) embedImpl = opts.embed;
      else {
        const lib = await (opts.importLib || importLib)();
        lib.env.allowLocalModels = false;
        if (opts.cacheDir) lib.env.cacheDir = opts.cacheDir;
        extractor = await lib.pipeline('feature-extraction', MODEL, {
          dtype: 'q8',
          progress_callback: (p) => { if (p && p.status === 'progress' && p.total) { S.progress = Math.round((p.loaded / p.total) * 100); S.emit(); } },
        });
      }
      const items = [...bank, ...EXTRA_FRAUD.map((t) => ({ text: t, label: 'fraud' })), ...EXTRA_NORMAL.map((t) => ({ text: t, label: 'normal' }))];
      S.refs = [];
      for (let i = 0; i < items.length; i += 16) {
        const chunk = items.slice(i, i + 16); const vecs = await embed(chunk.map((x) => x.text));
        chunk.forEach((x, j) => S.refs.push({ ...x, vec: vecs[j] }));
        S.progress = 100; S.emit();
      }
      // Самокалибровка: порог выше самого «подозрительного» обычного примера (leave-one-out)
      let maxNormal = -1;
      for (const r of S.refs) if (r.label === 'normal') maxNormal = Math.max(maxNormal, compare(r.vec, r.text).margin);
      S.threshold = Math.max(0.01, maxNormal + 0.005);
      S.state = 'ready'; S.emit();
    } catch (e) {
      S.state = 'error';
      S.error = typeof window !== 'undefined' && /fetch|network|Failed|CSP|Content Security|import/i.test(String(e && e.message))
        ? 'Не удалось скачать модель. Проверьте интернет или откройте сайт напрямую, не во встроенном окне (см. README).'
        : String(e && e.message || e);
      S.emit();
    }
  };

  // Возвращает признак для движка или null
  S.score = async function (text, opts) {
    if (S.state !== 'ready' || !text || !text.trim()) return null;
    const [vec] = await embed([text]);
    const c = compare(vec, opts && opts.excludeSelf ? text : null);
    const fires = c.margin >= S.threshold && c.fraud > 0.8;
    return {
      ...c, fires, threshold: S.threshold,
      hit: fires ? { feature: 'semantic', title: 'По смыслу похоже на мошенническую фразу (E5)', hint: `нейросеть: похоже на «${c.nearestFraud}»`, weight: 2, spans: [] } : null,
    };
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = S; else root.QorgauSemantic = S;
})(typeof window !== 'undefined' ? window : globalThis);
