'use strict';
/* Имитация Telegram Bot API для тестов: локальный HTTP-сервер с теми же адресами и форматом ответов,
   что у api.telegram.org. Бот подключается к нему по TELEGRAM_API_BASE и не отличает его от настоящего.
   Заодно умеет отвечать как OpenAI на /openai/audio/transcriptions. */

const http = require('http');

function createMockTelegram({ token = '123456:TEST-TOKEN', username = 'qorgau_test_bot', transcript = '', ocr = '' } = {}) {
  const queue = [];        // обновления, ещё не отданные боту
  const sent = [];         // всё, что бот вызвал (кроме getUpdates)
  const offsets = [];      // offset каждого вызова getUpdates
  const pollers = new Set();
  const settleWaiters = [];
  const files = new Map([
    ['voice-1', { path: 'voice/file_1.oga', data: Buffer.from('OggS-fake-voice') }],
    ['rec-1', { path: 'documents/file_2.m4a', data: Buffer.from('OggS-fake-voice') }],
    ['photo-1', { path: 'photos/file_3.jpg', data: Buffer.from('JPEG-fake-screenshot') }],
  ]);
  let updateId = 100, messageId = 5000, lastOffset = 0, server, url;

  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  const ok = (res, result) => json(res, 200, { ok: true, result });
  const fail = (res, code, description) => json(res, code, { ok: false, error_code: code, description });

  function readBody(req) {
    return new Promise((resolve) => { const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => resolve(Buffer.concat(chunks))); });
  }

  function deliver() {
    for (const p of [...pollers]) {
      const ready = queue.filter((u) => u.update_id >= p.offset);
      if (ready.length) { pollers.delete(p); clearTimeout(p.timer); ok(p.res, ready); }
    }
  }

  function noteOffset(offset) {
    offsets.push(offset);
    lastOffset = Math.max(lastOffset, offset);
    // getUpdates с offset подтверждает обработку всех более ранних обновлений
    for (let i = queue.length - 1; i >= 0; i--) if (queue[i].update_id < offset) queue.splice(i, 1);
    for (const w of [...settleWaiters]) if (offset > w.id) { settleWaiters.splice(settleWaiters.indexOf(w), 1); w.resolve(); }
  }

  async function handle(req, res) {
    const u = new URL(req.url, 'http://x');
    const body = await readBody(req);

    if (u.pathname === '/openai/audio/transcriptions') {
      if (req.headers.authorization !== 'Bearer test-openai-key') return json(res, 401, { error: 'bad key' });
      const form = body.toString('latin1');
      sent.push({ method: 'openai.transcribe', hasFile: form.includes('OggS-fake-voice'), model: /name="model"\r\n\r\n([^\r]+)/.exec(form)?.[1] });
      return json(res, 200, { text: transcript });
    }

    if (u.pathname === '/openai/chat/completions') {
      if (req.headers.authorization !== 'Bearer test-openai-key') return json(res, 401, { error: 'bad key' });
      const p = JSON.parse(body.toString('utf8'));
      const img = p.messages[0].content.find((c) => c.type === 'image_url').image_url.url;
      sent.push({ method: 'openai.ocr', model: p.model, hasImage: img === `data:image/jpeg;base64,${Buffer.from('JPEG-fake-screenshot').toString('base64')}` });
      return json(res, 200, { choices: [{ message: { content: ocr } }] });
    }

    const fileMatch = /^\/file\/bot([^/]+)\/(.+)$/.exec(u.pathname);
    if (fileMatch) {
      if (fileMatch[1] !== token) return fail(res, 401, 'Unauthorized');
      const f = [...files.values()].find((x) => x.path === fileMatch[2]);
      if (!f) return fail(res, 404, 'Not Found');
      res.writeHead(200, { 'content-type': 'application/octet-stream' }); return res.end(f.data);
    }

    const m = /^\/bot([^/]+)\/(\w+)$/.exec(u.pathname);
    if (!m) return fail(res, 404, 'Not Found');
    if (m[1] !== token) return fail(res, 401, 'Unauthorized');
    const method = m[2];
    let p = {};
    try { p = body.length ? JSON.parse(body.toString('utf8')) : {}; } catch { return fail(res, 400, 'Bad Request: invalid JSON'); }

    switch (method) {
      case 'getMe': return ok(res, { id: 42, is_bot: true, first_name: 'Qorgau', username });
      case 'deleteWebhook': case 'setMyCommands': sent.push({ method, ...p }); return ok(res, true);
      case 'getUpdates': {
        const offset = p.offset || 0;
        noteOffset(offset);
        const ready = queue.filter((x) => x.update_id >= offset);
        if (ready.length) return ok(res, ready);
        const poller = { offset, res, timer: setTimeout(() => { pollers.delete(poller); ok(res, []); }, Math.min(p.timeout || 0, 2) * 1000) };
        pollers.add(poller);
        res.on('close', () => { clearTimeout(poller.timer); pollers.delete(poller); });
        return;
      }
      case 'sendMessage': {
        if (!p.chat_id || !p.text) return fail(res, 400, 'Bad Request: message text is empty');
        if (p.text.length > 4096) return fail(res, 400, 'Bad Request: message is too long');
        const message = { message_id: ++messageId, chat: { id: p.chat_id }, date: Math.floor(Date.now() / 1000), text: p.text };
        sent.push({ method, ...p, message_id: message.message_id });
        return ok(res, message);
      }
      case 'editMessageReplyMarkup': case 'answerCallbackQuery': case 'sendChatAction':
        sent.push({ method, ...p }); return ok(res, true);
      case 'getFile': {
        const f = files.get(p.file_id);
        if (!f) return fail(res, 400, 'Bad Request: invalid file_id');
        sent.push({ method, ...p });
        return ok(res, { file_id: p.file_id, file_unique_id: 'u' + p.file_id, file_size: f.data.length, file_path: f.path });
      }
      default: return fail(res, 404, 'Not Found: method not found');
    }
  }

  return {
    token, username,
    get url() { return url; },
    sent, offsets,
    async start() {
      server = http.createServer((req, res) => { handle(req, res).catch((e) => fail(res, 500, e.message)); });
      await new Promise((r) => server.listen(0, '127.0.0.1', r));
      url = `http://127.0.0.1:${server.address().port}`;
      return url;
    },
    async close() {
      for (const p of pollers) { clearTimeout(p.timer); }
      pollers.clear();
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    },
    /** Добавить обновление; возвращает его update_id и индекс, с которого смотреть ответы. */
    push(update) {
      const u = { update_id: ++updateId, ...update };
      queue.push(u); deliver();
      return { id: u.update_id, since: sent.length };
    },
    /** Дождаться, пока бот обработает обновление (запросит следующий offset). */
    settled(id, timeout = 4000) {
      if (lastOffset > id) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const w = { id, resolve };
        settleWaiters.push(w);
        setTimeout(() => { const i = settleWaiters.indexOf(w); if (i >= 0) { settleWaiters.splice(i, 1); reject(new Error(`update ${id} не обработан`)); } }, timeout);
      });
    },
    get lastUpdateId() { return updateId; },
  };
}

/* ---------- конструкторы обновлений ---------- */
let mid = 1;
const privateMsg = (user, text, extra = {}) => ({ message: { message_id: mid++, date: 1, from: user, chat: { id: user.id, type: 'private', first_name: user.first_name }, text, ...extra } });
const groupMsg = (user, chatId, text, extra = {}) => ({ message: { message_id: mid++, date: 1, from: user, chat: { id: chatId, type: 'group', title: 'Семья' }, text, ...extra } });
const callback = (user, message, data) => ({ callback_query: { id: 'cb' + mid++, from: user, chat_instance: 'ci', message: { message_id: message.message_id, chat: { id: message.chat_id }, date: 1 }, data } });

module.exports = { createMockTelegram, privateMsg, groupMsg, callback };
