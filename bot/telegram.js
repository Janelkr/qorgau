'use strict';
/* Клиент Telegram Bot API на встроенном fetch (Node.js 18+), без внешних библиотек.
   Адрес API настраивается — в тестах вместо api.telegram.org подставляется локальный сервер. */

class TelegramError extends Error {
  constructor(method, code, description) {
    super(`Telegram ${method}: ${code} ${description}`);
    this.name = 'TelegramError';
    this.method = method;
    this.code = code;
    this.description = description;
  }
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal && signal.aborted) return reject(signal.reason || new Error('aborted'));
    const t = setTimeout(done, ms);
    function done() { if (signal) signal.removeEventListener('abort', onAbort); resolve(); }
    function onAbort() { clearTimeout(t); reject(signal.reason || new Error('aborted')); }
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

function createTelegramApi({ token, apiBase = 'https://api.telegram.org', fetchImpl = globalThis.fetch }) {
  if (!token) throw new Error('Не задан токен бота (TELEGRAM_BOT_TOKEN)');
  const root = apiBase.replace(/\/+$/, '');
  const base = `${root}/bot${token}`;

  /** Вызов метода API. Сетевые сбои и 429 (слишком часто) повторяются, остальные ошибки — исключение. */
  async function call(method, params = {}, { signal, retries = 2 } = {}) {
    for (let attempt = 0; ; attempt++) {
      let body;
      try {
        const res = await fetchImpl(`${base}/${method}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(params),
          signal,
        });
        body = await res.json();
      } catch (e) {
        if ((signal && signal.aborted) || attempt >= retries) throw e;
        await sleep(500 * (attempt + 1), signal);
        continue;
      }
      if (body && body.ok) return body.result;
      const code = body ? body.error_code : 0;
      const retryAfter = body && body.parameters && body.parameters.retry_after;
      if (code === 429 && retryAfter && attempt < retries) { await sleep(retryAfter * 1000, signal); continue; }
      throw new TelegramError(method, code, body ? body.description : 'пустой ответ');
    }
  }

  /** Скачивает файл по file_path из getFile. */
  async function downloadFile(filePath, { signal } = {}) {
    const res = await fetchImpl(`${root}/file/bot${token}/${filePath}`, { signal });
    if (!res.ok) throw new TelegramError('downloadFile', res.status, res.statusText);
    return Buffer.from(await res.arrayBuffer());
  }

  return { call, downloadFile };
}

module.exports = { createTelegramApi, TelegramError, sleep };
