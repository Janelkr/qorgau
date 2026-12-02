'use strict';
/* Qorgau — Telegram-бот. Тот же движок, что на сайте (../engine.js): правила, сценарий, проверка ссылок.
   Запуск: TELEGRAM_BOT_TOKEN=... node bot/bot.js   (или npm run bot, токен — в файле .env)

   Что умеет:
   • личный чат — проверяет пересланное сообщение / SMS / реплики звонящего, отвечает на RU или KZ;
     помнит переписку 30 минут (/new — начать заново) и показывает, как росло подозрение: 🟢 → 🟡 → 🔴;
   • записи разговоров и скриншоты — распознаются бесплатно на компьютере (bot/local.js) или через OpenAI;
   • /guardian — одноразовый код и ссылка (24 часа) для доверенного родственника;
     при высоком риске родственник получает уведомление (не чаще раза в 10 минут);
   • группа — молчит, пока всё спокойно, пишет только при высоком риске;
   • кнопки «Верно» / «Это ошибка» — только отмеченные примеры сохраняются в data/feedback.jsonl;
   • без программ распознавания и без ключа бот просит прислать текст. */

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const Qorgau = require('../engine.js');
const { createTelegramApi, sleep } = require('./telegram.js');
const { Store } = require('./store.js');
const { T, esc, cut, pickLang, formatResult, signsList } = require('./texts.js');
const { createTranscriber, createImageReader } = require('./voice.js');
const { createLocalTranscriber, createLocalImageReader } = require('./local.js');
const { loadEnv } = require('./env.js');
const { createSemantic } = require('./semantic.js');

const MAX_TEXT = 4000;                     // длиннее Telegram всё равно не пропустит
const CHECK_TTL_MS = 24 * 60 * 60 * 1000;  // текст для кнопок отзыва живёт только в памяти, не дольше суток
const MAX_CHECKS = 1000;
const MAX_VOICE_SEC = 15 * 60;             // голосовые и записи разговоров — до 15 минут
const MAX_FILE_BYTES = 20 * 1024 * 1024;   // больше Telegram не даёт скачать боту
const AUDIO_EXT = /\.(mp3|m4a|mp4|wav|ogg|oga|opus|aac|amr|flac|webm|3gp)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|heic)$/i;
const CONVO_TTL_MS = 30 * 60 * 1000;      // переписка продолжается, если новое сообщение пришло в течение 30 минут
const MAX_CONVO_LINES = 40;                // сколько последних строк переписки помнить
const MAX_CONVOS = 1000;
const LEVEL_ICON = { none: '🟢', medium: '🟡', high: '🔴' };
const LINK_RX = /(?:https?:\/\/|www\.)\S+|(?<![\p{L}\p{N}@.-])[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/\S*)?/iu;
const COMMANDS = {
  ru: [['start', 'Начать'], ['help', 'Как пользоваться'], ['new', 'Начать новую переписку'], ['guardian', 'Подключить доверенного родственника'], ['family', 'Кто подключён'], ['unlink', 'Отключить родственников'], ['lang', 'Қазақ тілі / русский']],
  kk: [['start', 'Бастау'], ['help', 'Қалай қолдану'], ['new', 'Жаңа хат алмасу'], ['guardian', 'Сенімді туысты қосу'], ['family', 'Кім қосылған'], ['unlink', 'Туыстарды ажырату'], ['lang', 'Русский язык / қазақ тілі']],
};

const defaultLog = (event, meta = {}) => console.log(JSON.stringify({ ts: new Date().toISOString(), event, ...meta }));
const isGroup = (chat) => chat && (chat.type === 'group' || chat.type === 'supergroup');
const nameOf = (u) => (u && [u.first_name, u.last_name].filter(Boolean).join(' ').trim()) || 'Без имени';

/** Проверка текста тем же движком, что на сайте. Есть ссылка — режим SMS; несколько строк — разговор по репликам. */
function check(text) {
  const mode = LINK_RX.test(text) ? 'sms' : 'call';
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
  if (mode === 'call' && lines.length > 1) {
    const dialog = Qorgau.analyzeDialog(lines, { mode });
    return { r: dialog.final, dialog, mode };
  }
  return { r: Qorgau.analyze(text, { mode }), dialog: null, mode };
}

/** Правила + второе мнение нейросети E5. Нейросеть спрашиваем, только если правила не подняли тревогу,
    и только про последнее сообщение: длинная переписка размывает смысл. Без модели — одни правила. */
async function checkWithSemantic(text, latest, semantic, log) {
  const base = check(text);
  if (!semantic || semantic.state !== 'ready' || base.r.alarm) return base;
  let s = null;
  try { s = await semantic.score(latest); } catch (e) { log('semantic_failed', { error: e.message }); }
  if (!s || !s.hit) return base;
  return { ...base, r: Qorgau.analyze(text, { mode: base.mode, extraHits: [s.hit] }) };
}

function createBot(opts = {}) {
  const now = opts.now || Date.now;
  const log = opts.log || defaultLog;
  const dataDir = opts.dataDir || path.join(__dirname, '..', 'data');
  const pollTimeout = opts.pollTimeout ?? 30;
  const api = createTelegramApi({ token: opts.token, apiBase: opts.apiBase, fetchImpl: opts.fetchImpl });
  const store = new Store(path.join(dataDir, 'state.json'), { now });
  const feedbackFile = path.join(dataDir, 'feedback.jsonl');
  // Распознавание: ключ OpenAI, иначе — бесплатное локальное (opts.transcribe / opts.readImage), иначе выключено
  const transcribe = createTranscriber({ apiKey: opts.openaiKey, baseUrl: opts.openaiBase, model: opts.openaiModel, fetchImpl: opts.fetchImpl }) || opts.transcribe || null;
  const readImage = createImageReader({ apiKey: opts.openaiKey, baseUrl: opts.openaiBase, model: opts.openaiVisionModel, fetchImpl: opts.fetchImpl }) || opts.readImage || null;
  const engineOf = (fn, local) => (!fn ? false : fn === local ? 'local' : 'openai');
  const checks = new Map(); // id → проверка, ждущая отзыва (только в памяти)
  const marked = new Set(); // id уже отмеченных проверок — чтобы повторное нажатие не создало дубликат
  // История переписки в личном чате: только в памяти, забывается через 30 минут тишины или по /new
  const convos = new Map(); // chatId → { lines, levels, alarmed, ts }
  let me = null, running = false, abort = null, loop = null;

  /* ---------- отправка ---------- */
  // id из state.json хранятся строками — Telegram отдаём числом, как он сам их присылает
  const chatIdOf = (id) => (typeof id === 'string' && /^-?\d+$/.test(id) ? Number(id) : id);
  const send = (chatId, text, extra = {}) => api.call('sendMessage', {
    chat_id: chatIdOf(chatId), text, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...extra,
  });
  const replyTo = (msg, text, extra = {}) => send(msg.chat.id, text, { reply_parameters: { message_id: msg.message_id, allow_sending_without_reply: true }, ...extra });
  const feedbackKeyboard = (id, lang) => ({ inline_keyboard: [[
    { text: T[lang].btnOk, callback_data: `fb:ok:${id}` }, { text: T[lang].btnBad, callback_data: `fb:bad:${id}` },
  ]] });

  function remember(entry) {
    const t = now();
    for (const [k, v] of checks) if (t - v.ts > CHECK_TTL_MS) checks.delete(k);
    while (checks.size >= MAX_CHECKS) checks.delete(checks.keys().next().value);
    const id = crypto.randomBytes(6).toString('base64url');
    checks.set(id, { ...entry, ts: t });
    return id;
  }

  /** Добавляет сообщение в переписку чата. Возвращает переписку (новую, если прошлая устарела). */
  function addToConvo(chatId, text) {
    const t = now();
    for (const [k, v] of convos) if (t - v.ts > CONVO_TTL_MS) convos.delete(k);
    let c = convos.get(chatId);
    if (!c) {
      while (convos.size >= MAX_CONVOS) convos.delete(convos.keys().next().value);
      c = { lines: [], levels: [], alarmed: false, ts: t };
      convos.set(chatId, c);
    }
    c.lines.push(...text.split('\n').map((x) => x.trim()).filter(Boolean));
    if (c.lines.length > MAX_CONVO_LINES) c.lines = c.lines.slice(-MAX_CONVO_LINES);
    c.ts = t;
    return c;
  }

  /** Строки над вердиктом: как менялась переписка от сообщения к сообщению. */
  function convoHeader(c, lang) {
    const t = T[lang];
    if (c.levels.length < 2 || c.levels.every((l) => l === 'none')) return []; // одни 🟢 — показывать нечего
    const trail = c.levels.slice(-10).map((l) => LEVEL_ICON[l]).join(' → ');
    const rank = { none: 0, medium: 1, high: 2 };
    const [prev, cur] = c.levels.slice(-2);
    const out = [t.convo(trail)];
    if (rank[cur] > rank[prev]) out.push(t.trendUp);
    return [...out, ''];
  }

  /* ---------- уведомление родственникам ---------- */
  async function notifyGuardians(user, r, lang) {
    const links = store.guardiansOf(user.id);
    if (!links.length) return [T[lang].noGuardians];
    if (!store.canNotify(user.id)) return [T[lang].guardiansRecently];
    store.markNotified(user.id);
    const told = [];
    for (const l of links) {
      const gl = store.getLang(l.guardian) || l.guardianLang || 'ru';
      try {
        await send(l.guardian, T[gl].notify(esc(nameOf(user)), r.score, esc(signsList(r, gl))));
        told.push(esc(l.guardianName));
        log('guardian_notified');
      } catch (e) { log('guardian_notify_failed', { code: e.code }); }
    }
    return told.length ? [T[lang].guardiansTold(told.join(', '))] : [];
  }

  /* ---------- проверка текста ---------- */
  async function handleText(msg, rawText, { heard = null, seen = null } = {}) {
    const text = rawText.slice(0, MAX_TEXT);
    const group = isGroup(msg.chat);
    const lang = pickLang(store.getLang(msg.chat.id), text, msg.from && msg.from.language_code);

    if (group) { // в группе каждое сообщение отдельно и молчим, пока всё спокойно
      const { r, dialog, mode } = await checkWithSemantic(text, text, opts.semantic, log);
      log('checked', { chat: 'group', mode, score: r.score });
      if (!r.alarm) return;
      const id = remember({ chatId: msg.chat.id, text, mode, score: r.score, level: r.level, features: r.hits.map((h) => h.feature), lang, chat: 'group' });
      return replyTo(msg, formatResult(r, { lang, dialog, group, heard, seen }), { reply_markup: feedbackKeyboard(id, lang) });
    }

    // В личном чате смотрим на всю переписку: сообщения можно присылать по одному
    const c = addToConvo(msg.chat.id, text);
    const whole = c.lines.join('\n');
    const { r: rAll, dialog, mode } = await checkWithSemantic(whole, text, opts.semantic, log);
    // Схему называем по последнему сообщению: новое SMS после «родственника в беде» — это фишинг, а не «родственник»
    const own = c.lines.length > text.split('\n').filter((x) => x.trim()).length ? check(text).r : null;
    const r = own && own.scenario.scheme ? { ...rAll, scenario: { ...rAll.scenario, scheme: own.scenario.scheme } } : rAll;
    c.levels.push(r.level);
    log('checked', { chat: 'private', mode, score: r.score, turns: c.levels.length });

    const extra = r.alarm && !c.alarmed ? await notifyGuardians(msg.from, r, lang) : []; // родственнику — один раз за переписку
    if (r.alarm) c.alarmed = true;
    const first = c.levels.length === 1;
    const id = remember({ chatId: msg.chat.id, text: whole, mode, score: r.score, level: r.level, features: r.hits.map((h) => h.feature), lang, chat: 'private' });
    const body = formatResult(r, { lang, dialog: first ? dialog : null, extra, heard, seen });
    const reply = [...convoHeader(c, lang), body, ...(first ? ['', T[lang].convoHint] : [])].join('\n');
    await replyTo(msg, reply, { reply_markup: feedbackKeyboard(id, lang) });
  }

  /* ---------- какие файлы что содержат ---------- */
  // Запись разговора приходит по-разному: голосовое, аудио, кружок, видео или файл (.m4a, .mp3, .amr…)
  function audioOf(msg) {
    const d = msg.document;
    if (msg.voice || msg.audio || msg.video_note || msg.video) return msg.voice || msg.audio || msg.video_note || msg.video;
    if (d && (/^(audio|video)\//.test(d.mime_type || '') || AUDIO_EXT.test(d.file_name || ''))) return d;
    return null;
  }
  function imageOf(msg) {
    if (msg.photo && msg.photo.length) return { ...msg.photo[msg.photo.length - 1], mime_type: 'image/jpeg' }; // самый крупный размер
    const d = msg.document;
    if (d && (/^image\//.test(d.mime_type || '') || IMAGE_EXT.test(d.file_name || ''))) return d;
    return null;
  }

  /* ---------- голосовые и записи разговоров ---------- */
  async function handleVoice(msg, media) {
    const group = isGroup(msg.chat);
    const lang = pickLang(store.getLang(msg.chat.id), '', msg.from && msg.from.language_code);
    if (!transcribe) { if (!group) await replyTo(msg, T[lang].voiceNoKey); return; }
    if ((media.duration || 0) > MAX_VOICE_SEC || (media.file_size || 0) > MAX_FILE_BYTES) { if (!group) await replyTo(msg, T[lang].voiceTooLong); return; }
    try {
      if (!group) api.call('sendChatAction', { chat_id: msg.chat.id, action: 'typing' }).catch(() => {});
      const file = await api.call('getFile', { file_id: media.file_id });
      const audio = await api.downloadFile(file.file_path);
      const heard = await transcribe(audio, { filename: media.file_name || path.basename(file.file_path || 'voice.ogg'), mime: media.mime_type || 'audio/ogg' });
      if (!heard) throw new Error('пустая расшифровка');
      await handleText(msg, heard, { heard });
    } catch (e) {
      log('voice_failed', { error: e.message });
      if (!group) await replyTo(msg, T[lang].voiceFail);
    }
  }

  /* ---------- скриншоты ---------- */
  async function handleImage(msg, media) {
    if (isGroup(msg.chat)) return; // в группе картинки не читаем: это чужие фото и платный внешний сервис
    const lang = pickLang(store.getLang(msg.chat.id), '', msg.from && msg.from.language_code);
    const caption = (msg.caption || '').trim();
    if (!readImage) { if (caption) return handleText(msg, caption); return replyTo(msg, T[lang].photoNoKey); }
    if ((media.file_size || 0) > MAX_FILE_BYTES) return replyTo(msg, T[lang].photoTooBig);
    let seen;
    try {
      api.call('sendChatAction', { chat_id: msg.chat.id, action: 'typing' }).catch(() => {});
      const file = await api.call('getFile', { file_id: media.file_id });
      const image = await api.downloadFile(file.file_path);
      seen = await readImage(image, { mime: media.mime_type || 'image/jpeg' });
    } catch (e) {
      log('image_failed', { error: e.message });
      if (caption) return handleText(msg, caption);
      return replyTo(msg, T[lang].photoFail);
    }
    if (!seen && !caption) return replyTo(msg, T[lang].photoNoText);
    log('image_read', { chars: seen.length });
    return handleText(msg, [seen, caption].filter(Boolean).join('\n'), { seen: seen || null });
  }

  /* ---------- доверенный родственник ---------- */
  async function redeem(msg, code, lang) {
    const res = store.redeemCode(code, msg.from.id, nameOf(msg.from));
    if (res.error) { await replyTo(msg, T[lang].linkErr[res.error]); log('link_failed', { reason: res.error }); return; }
    const link = res.link;
    link.guardianLang = lang; store.save();
    await replyTo(msg, T[lang].linkedGuardian(esc(link.wardName)));
    const wl = store.getLang(link.ward) || 'ru';
    try { await send(link.ward, T[wl].linkedWard(esc(link.guardianName))); } catch (e) { log('ward_notify_failed', { code: e.code }); }
    log('linked');
  }

  /* ---------- команды ---------- */
  async function handleCommand(msg, cmd, arg) {
    const group = isGroup(msg.chat);
    const lang = pickLang(store.getLang(msg.chat.id), '', msg.from && msg.from.language_code);
    const t = T[lang];
    const privateOnly = async () => { await replyTo(msg, t.privateOnly); };
    switch (cmd) {
      case 'start': {
        const m = /^g_([A-Za-z0-9]+)$/.exec(arg);
        if (m && !group) return redeem(msg, m[1], lang);
        return replyTo(msg, group ? t.groupHello : t.help);
      }
      case 'help': return replyTo(msg, group ? t.groupHello : t.help);
      case 'new': {
        if (group) return privateOnly();
        convos.delete(msg.chat.id);
        return replyTo(msg, t.newConvo);
      }
      case 'guardian': {
        if (group) return privateOnly();
        const { code } = store.createCode(msg.from.id, nameOf(msg.from));
        const link = me && me.username ? `https://t.me/${me.username}?start=g_${code}` : null;
        log('code_created');
        return replyTo(msg, t.code(code, link));
      }
      case 'link': {
        if (group) return privateOnly();
        if (!arg) return replyTo(msg, t.linkUsage);
        return redeem(msg, arg, lang);
      }
      case 'family': {
        if (group) return privateOnly();
        const g = store.guardiansOf(msg.from.id).map((l) => esc(l.guardianName));
        const w = store.wardsOf(msg.from.id).map((l) => esc(l.wardName));
        return replyTo(msg, t.family(g, w));
      }
      case 'unlink': case 'stop': {
        if (group) return privateOnly();
        const removed = store.unlinkAll(msg.from.id);
        const me_ = String(msg.from.id);
        for (const l of removed) {
          const other = l.ward === me_ ? l.guardian : l.ward;
          const ol = store.getLang(other) || (l.ward === me_ ? l.guardianLang : null) || 'ru';
          try { await send(other, T[ol].unlinkedOther(esc(nameOf(msg.from)))); } catch (e) { log('unlink_notify_failed', { code: e.code }); }
        }
        log('unlinked', { n: removed.length });
        return replyTo(msg, t.unlinked(removed.length));
      }
      case 'lang': {
        const want = /^(ru|kk|kz)$/i.test(arg) ? arg.toLowerCase().replace('kz', 'kk') : lang === 'kk' ? 'ru' : 'kk';
        store.setLang(msg.chat.id, want);
        return replyTo(msg, T[want].lang);
      }
      default:
        if (!group) return replyTo(msg, t.unknown);
    }
  }

  /* ---------- отзывы ---------- */
  async function handleCallback(cb) {
    const data = cb.data || '';
    const msg = cb.message;
    const lang = pickLang(msg ? store.getLang(msg.chat.id) : null, '', cb.from && cb.from.language_code);
    const answer = (text) => api.call('answerCallbackQuery', { callback_query_id: cb.id, text });
    const m = /^fb:(ok|bad|done):?(.*)$/.exec(data);
    if (!m) return answer('');
    if (m[1] === 'done' || marked.has(m[2])) return answer(T[lang].fbDone);
    const entry = checks.get(m[2]);
    if (!entry || (msg && entry.chatId !== msg.chat.id) || now() - entry.ts > CHECK_TTL_MS) {
      checks.delete(m[2]);
      await answer(T[lang].fbExpired);
      if (msg) await api.call('editMessageReplyMarkup', { chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
      return;
    }
    checks.delete(m[2]); // одна отметка на проверку
    marked.add(m[2]);
    if (marked.size > MAX_CHECKS) marked.delete(marked.values().next().value);
    const verdict = m[1] === 'ok' ? 'correct' : 'wrong';
    const record = { ts: new Date(now()).toISOString(), verdict, text: entry.text, mode: entry.mode, score: entry.score, level: entry.level, features: entry.features, lang: entry.lang, chat: entry.chat, engine: Qorgau.version };
    fs.mkdirSync(dataDir, { recursive: true });
    fs.appendFileSync(feedbackFile, JSON.stringify(record) + '\n');
    log('feedback', { verdict });
    const el = entry.lang;
    await answer(T[el].fbThanks);
    if (msg) {
      await api.call('editMessageReplyMarkup', {
        chat_id: msg.chat.id, message_id: msg.message_id,
        reply_markup: { inline_keyboard: [[{ text: verdict === 'correct' ? T[el].markedOk : T[el].markedBad, callback_data: 'fb:done' }]] },
      }).catch(() => {});
    }
  }

  /* ---------- разбор обновления ---------- */
  async function handleUpdate(u) {
    if (u.callback_query) return handleCallback(u.callback_query);
    if (u.my_chat_member) {
      const c = u.my_chat_member;
      const joined = ['member', 'administrator'].includes(c.new_chat_member.status) && ['left', 'kicked'].includes(c.old_chat_member.status);
      if (joined && isGroup(c.chat)) { const lang = pickLang(store.getLang(c.chat.id), '', c.from && c.from.language_code); await send(c.chat.id, T[lang].groupHello); log('group_joined'); }
      return;
    }
    const msg = u.message;
    if (!msg || !msg.chat || !msg.from || msg.from.is_bot) return;
    if (msg.chat.type === 'channel') return;

    const text = msg.text || msg.caption || '';
    const cmd = msg.text && /^\/([a-z_]+)(?:@(\w+))?(?:\s+([\s\S]*))?$/i.exec(msg.text.trim());
    if (cmd) {
      if (cmd[2] && me && cmd[2].toLowerCase() !== String(me.username).toLowerCase()) return; // команда другому боту
      return handleCommand(msg, cmd[1].toLowerCase(), (cmd[3] || '').trim());
    }
    const audio = audioOf(msg);
    if (audio) return handleVoice(msg, audio);
    const image = imageOf(msg);
    if (image) return handleImage(msg, image);
    if (text.trim()) return handleText(msg, text.trim());
    if (!isGroup(msg.chat)) {
      const lang = pickLang(store.getLang(msg.chat.id), '', msg.from.language_code);
      return replyTo(msg, T[lang].nonText);
    }
  }

  /* ---------- цикл long polling ---------- */
  async function poll() {
    let backoff = 1000;
    while (running) {
      try {
        const updates = await api.call('getUpdates', { offset: store.offset, timeout: pollTimeout, allowed_updates: ['message', 'callback_query', 'my_chat_member'] }, { signal: abort.signal, retries: 0 });
        backoff = 1000;
        for (const u of updates) {
          try { await handleUpdate(u); }
          catch (e) { log('update_failed', { error: e.message }); }
          store.setOffset(u.update_id + 1); // отмечаем обработанным, чтобы после перезапуска не повторять
        }
      } catch (e) {
        if (!running) break;
        log('poll_failed', { error: e.message, code: e.code });
        if (e.code === 401) { running = false; throw new Error('Неверный TELEGRAM_BOT_TOKEN'); }
        try { await sleep(backoff, abort.signal); } catch { break; }
        backoff = Math.min(backoff * 2, 30000);
      }
    }
  }

  async function start() {
    me = await api.call('getMe');
    await api.call('deleteWebhook', { drop_pending_updates: false }).catch(() => {});
    for (const [lang, list] of Object.entries(COMMANDS)) {
      const params = { commands: list.map(([command, description]) => ({ command, description })) };
      if (lang === 'kk') params.language_code = 'kk';
      await api.call('setMyCommands', params).catch((e) => log('set_commands_failed', { error: e.message }));
    }
    running = true;
    abort = new AbortController();
    log('started', { bot: me.username, voice: engineOf(transcribe, opts.transcribe), screenshots: engineOf(readImage, opts.readImage), semantic: opts.semantic ? 'e5' : false });
    loop = poll().catch((e) => { log('fatal', { error: e.message }); if (opts.onFatal) opts.onFatal(e); });
    return me;
  }

  async function stop() {
    if (!running && !loop) return;
    running = false;
    if (abort) abort.abort();
    try { await loop; } catch { /* остановка */ }
    loop = null;
    store.save();
    log('stopped');
  }

  return { start, stop, handleUpdate, store, get me() { return me; }, get pending() { return checks.size; } };
}

/* ---------- запуск из командной строки ---------- */
if (require.main === module) {
  loadEnv(path.join(__dirname, '..', '.env'));
  const env = process.env;
  if (!env.TELEGRAM_BOT_TOKEN) {
    console.error('Не задан TELEGRAM_BOT_TOKEN. Скопируйте .env.example в .env и впишите токен от @BotFather.');
    process.exit(1);
  }
  const bot = createBot({
    token: env.TELEGRAM_BOT_TOKEN,
    apiBase: env.TELEGRAM_API_BASE || undefined,
    dataDir: env.QORGAU_DATA_DIR ? path.resolve(env.QORGAU_DATA_DIR) : undefined,
    openaiKey: env.OPENAI_API_KEY || undefined,
    openaiBase: env.OPENAI_BASE_URL || undefined,
    openaiModel: env.OPENAI_MODEL || undefined,
    openaiVisionModel: env.OPENAI_VISION_MODEL || undefined,
    // Без ключа OpenAI — бесплатно на этом компьютере (whisper.cpp, ffmpeg, Tesseract), если они установлены
    ...(env.LOCAL_RECOGNITION === 'off' ? {} : {
      transcribe: createLocalTranscriber({ model: env.WHISPER_MODEL ? path.resolve(env.WHISPER_MODEL) : undefined, lang: env.WHISPER_LANG || undefined }),
      readImage: createLocalImageReader({ tessdataDir: env.TESSDATA_DIR ? path.resolve(env.TESSDATA_DIR) : undefined }),
    }),
    // Нейросеть E5 — второе мнение к правилам; модель скачается при первом запуске (~120 МБ в models/transformers)
    semantic: env.SEMANTIC === 'off' ? null : createSemantic({ log: defaultLog }),
    onFatal: (e) => { console.error(e.message); process.exit(1); },
  });
  bot.start().catch((e) => { console.error('Не удалось запустить бота:', e.message); process.exit(1); });
  const shutdown = () => bot.stop().then(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createBot, check };
