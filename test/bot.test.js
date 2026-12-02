'use strict';
/* 26 сценариев переписки с ботом. Telegram подменён локальным сервером (mock-telegram.js):
   бот работает по настоящему HTTP, через тот же цикл getUpdates, что и в бою.
   Запуск: npm test  (или node --test test/) */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createBot } = require('../bot/bot.js');
const { createMockTelegram, privateMsg, groupMsg, callback } = require('./mock-telegram.js');

const AIGUL = { id: 1001, is_bot: false, first_name: 'Айгуль', language_code: 'ru' };
const ERLAN = { id: 1002, is_bot: false, first_name: 'Ерлан', language_code: 'ru' };
const DANA = { id: 1003, is_bot: false, first_name: 'Дана', language_code: 'ru' };
const FAMILY_CHAT = -2001;
const DANGER = 'Включите видеозвонок и покажите лицо в камеру. Никому об этом не говорите.';
const MIN = 60 * 1000;

/** Поднимает имитацию Telegram и бота. Возвращает помощников для сценария. */
async function setup(t, { dataDir, transcript, ocr, withVoiceKey = false, semantic } = {}) {
  const tg = createMockTelegram({ transcript, ocr });
  await tg.start();
  const dir = dataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'qorgau-'));
  const clock = { t: Date.UTC(2026, 10, 27, 10, 0, 0) };
  const bot = createBot({
    token: tg.token, apiBase: tg.url, dataDir: dir, now: () => clock.t, log: () => {}, pollTimeout: 1, semantic,
    ...(withVoiceKey ? { openaiKey: 'test-openai-key', openaiBase: `${tg.url}/openai` } : {}),
  });
  await bot.start();
  t.after(async () => { await bot.stop(); await tg.close(); });

  /** Отправить обновление и дождаться, пока бот его обработает. Возвращает всё, что бот отправил в ответ. */
  async function say(update) {
    const { id, since } = tg.push(update);
    await tg.settled(id);
    return tg.sent.slice(since);
  }
  const msgs = (out, chatId) => out.filter((x) => x.method === 'sendMessage' && (chatId === undefined || x.chat_id === chatId));
  const one = (out, chatId) => { const list = msgs(out, chatId); assert.equal(list.length, 1, `ожидалось одно сообщение в чат ${chatId}, получено ${list.length}`); return list[0]; };
  return { tg, bot, dir, clock, say, msgs, one };
}

/** Мама получает код, сын открывает ссылку. Возвращает код. */
async function linkFamily(s) {
  const out = await s.say(privateMsg(AIGUL, '/guardian'));
  const code = /start=g_([A-Z0-9]{6})/.exec(s.one(out, AIGUL.id).text)[1];
  await s.say(privateMsg(ERLAN, `/start g_${code}`));
  return code;
}

/* ===================== Опасные и безопасные фразы, казахский (3) ===================== */

test('1. Опасная фраза: понятный вердикт без баллов, признаки и кнопки отзыва', async (t) => {
  const s = await setup(t);
  const out = await s.say(privateMsg(AIGUL, DANGER));
  const m = s.one(out, AIGUL.id);
  assert.match(m.text, /Очень похоже на мошенников/);
  assert.match(m.text, /• просят: показать лицо, включить видео/);
  assert.match(m.text, /• требуют держать в секрете/);
  assert.match(m.text, /Положите трубку\. Не показывайте лицо/);
  assert.match(m.text, /<i>Қоңырау шалушының өтінішімен бетіңізді/); // совет и на казахском
  assert.equal(m.parse_mode, 'HTML');
  assert.ok(m.reply_parameters.message_id > 0, 'ответ привязан к сообщению');
  const btns = m.reply_markup.inline_keyboard[0].map((b) => b.text);
  assert.deepEqual(btns, ['✅ Верно', '❌ Это ошибка']);
});

test('2. Безопасная фраза: риска нет, без тревоги', async (t) => {
  const s = await setup(t);
  const m = s.one(await s.say(privateMsg(AIGUL, 'Привет, я задержусь на работе, купи хлеба по дороге.')), AIGUL.id);
  assert.match(m.text, /Признаков мошенничества не нашёл/);
  assert.match(m.text, /Это не гарантия/);
  assert.doesNotMatch(m.text, /Очень похоже на мошенников/);
});

test('3. Казахская фраза: ответ на казахском', async (t) => {
  const s = await setup(t);
  const m = s.one(await s.say(privateMsg(AIGUL, 'Бейнеқоңырауды қосып, бетіңізді камераға көрсетіңіз. Бұл туралы ешкімге айтпаңыз.')), AIGUL.id);
  assert.match(m.text, /Алаяқтарға қатты ұқсайды/);
  assert.match(m.text, /бетті көрсетуді, бейнені қосуды сұрайды/);
  assert.match(m.text, /Тұтқаны қойыңыз/);
  assert.deepEqual(m.reply_markup.inline_keyboard[0].map((b) => b.text), ['✅ Дұрыс', '❌ Қате']);
});

/* ===================== SMS со ссылками (2) ===================== */

test('4. Поддельное SMS: видеоверификация по ссылке-двойнику', async (t) => {
  const s = await setup(t);
  const m = s.one(await s.say(privateMsg(AIGUL, 'Kaspi: пройдите видеоверификацию по ссылке kaspi-verify.top, иначе кредит будет одобрен')), AIGUL.id);
  assert.match(m.text, /Очень похоже на мошенников/);
  assert.match(m.text, /просят пройти проверку лица по ссылке/);
  assert.match(m.text, /ссылка подделывает адрес банка/);
  assert.equal(m.link_preview_options.is_disabled, true, 'превью подозрительной ссылки не показываем');
});

test('5. Настоящее SMS с официальной ссылкой: риска нет', async (t) => {
  const s = await setup(t);
  const m = s.one(await s.say(privateMsg(AIGUL, 'eGov: ваша справка готова. Скачайте в личном кабинете на egov.kz')), AIGUL.id);
  assert.match(m.text, /Признаков мошенничества не нашёл/);
  assert.match(m.text, /официальные домены: egov\.kz/);
});

/* ===================== Разговор по репликам (1) ===================== */

test('6. Реплики звонящего: на какой реплике включилась бы тревога', async (t) => {
  const s = await setup(t);
  const lines = [
    'Здравствуйте, вас беспокоит служба безопасности банка.',
    'На ваше имя сейчас оформляют кредит.',
    'Нужно действовать срочно, не кладите трубку.',
    'Вам нужно пройти биометрию в приложении.',
  ].join('\n');
  const m = s.one(await s.say(privateMsg(AIGUL, lines)), AIGUL.id);
  assert.match(m.text, /Очень похоже на мошенников/);
  assert.match(m.text, /Тревога включилась бы на реплике 3 из 4/);
  assert.match(m.text, /Схема: <b>«Защитите счёт» через биометрию<\/b>/);
});

/* ===================== Доверенный родственник (6) ===================== */

test('7. /guardian: одноразовый код и ссылка на 24 часа', async (t) => {
  const s = await setup(t);
  const m = s.one(await s.say(privateMsg(AIGUL, '/guardian')), AIGUL.id);
  const code = /https:\/\/t\.me\/qorgau_test_bot\?start=g_([A-Z0-9]{6})/.exec(m.text);
  assert.ok(code, 'в ответе есть ссылка с кодом');
  assert.match(m.text, new RegExp(`/link ${code[1]}`));
  assert.match(m.text, /24 часа/);
  const saved = JSON.parse(fs.readFileSync(path.join(s.dir, 'state.json'), 'utf8'));
  assert.equal(saved.codes[code[1]].ward, String(AIGUL.id));
  assert.equal(saved.codes[code[1]].expires, s.clock.t + 24 * 60 * MIN);
});

test('8. Сын открывает ссылку: связь создана, оба получают подтверждение', async (t) => {
  const s = await setup(t);
  const out = await s.say(privateMsg(AIGUL, '/guardian'));
  const code = /start=g_([A-Z0-9]{6})/.exec(s.one(out, AIGUL.id).text)[1];
  const out2 = await s.say(privateMsg(ERLAN, `/start g_${code}`));
  assert.match(s.one(out2, ERLAN.id).text, /Вы — доверенный родственник для <b>Айгуль<\/b>/);
  assert.match(s.one(out2, AIGUL.id).text, /<b>Ерлан<\/b> подключился как доверенный родственник/);
  const fam = s.one(await s.say(privateMsg(AIGUL, '/family')), AIGUL.id);
  assert.match(fam.text, /Вас защищают: Ерлан/);
});

test('9. Опасное сообщение маме — уведомление сыну', async (t) => {
  const s = await setup(t);
  await linkFamily(s);
  const out = await s.say(privateMsg(AIGUL, DANGER));
  const toSon = s.one(out, ERLAN.id);
  assert.match(toSon.text, /<b>Айгуль<\/b>, похоже, сейчас разговаривает с мошенниками/);
  assert.match(toSon.text, /Признаки: просят показать лицо, включить видео, требуют держать в секрете\./);
  assert.match(toSon.text, /Позвоните прямо сейчас и попросите положить трубку/);
  assert.doesNotMatch(toSon.text, /видеозвонок и покажите/, 'текст разговора родственнику не пересылается');
  assert.match(s.one(out, AIGUL.id).text, /Я написал доверенному родственнику: Ерлан/);
  // безопасное сообщение родственника не тревожит
  const calm = await s.say(privateMsg(AIGUL, 'Сынок, приезжай в субботу на обед.'));
  assert.equal(s.msgs(calm, ERLAN.id).length, 0);
});

test('10. Защита от спама: не чаще раза в 10 минут', async (t) => {
  const s = await setup(t);
  await linkFamily(s);
  assert.equal(s.msgs(await s.say(privateMsg(AIGUL, DANGER)), ERLAN.id).length, 1);
  s.clock.t += 9 * MIN;
  await s.say(privateMsg(AIGUL, '/new')); // новая переписка — иначе родственнику пишем один раз за переписку
  const again = await s.say(privateMsg(AIGUL, DANGER));
  assert.equal(s.msgs(again, ERLAN.id).length, 0, 'через 9 минут повторно не пишем');
  assert.match(s.one(again, AIGUL.id).text, /уже писал несколько минут назад/);
  s.clock.t += 1 * MIN;
  await s.say(privateMsg(AIGUL, '/new'));
  assert.equal(s.msgs(await s.say(privateMsg(AIGUL, DANGER)), ERLAN.id).length, 1, 'через 10 минут — снова');
});

/* ===================== История переписки ===================== */

test('19. Переписка по одному сообщению: бот видит, как растёт подозрение', async (t) => {
  const s = await setup(t);
  await linkFamily(s);
  const m1 = s.one(await s.say(privateMsg(AIGUL, 'Здравствуйте, Айгуль Сериковна.')), AIGUL.id);
  assert.match(m1.text, /Признаков мошенничества не нашёл/);
  assert.match(m1.text, /Присылайте следующие сообщения по одному/);

  s.clock.t += 1 * MIN;
  const m2 = s.one(await s.say(privateMsg(AIGUL, 'По вашей карте зафиксирована подозрительная операция, нужно защитить счёт.')), AIGUL.id);
  assert.match(m2.text, /Вся переписка: 🟢 → 🟡/);
  assert.match(m2.text, /Стало подозрительнее/);
  assert.doesNotMatch(m2.text, /Присылайте следующие/, 'подсказка — только в первом ответе');

  s.clock.t += 1 * MIN;
  const out3 = await s.say(privateMsg(AIGUL, 'Назовите код из SMS, который сейчас придёт.'));
  const m3 = s.one(out3, AIGUL.id);
  assert.match(m3.text, /Вся переписка: 🟢 → 🟡 → 🔴/);
  assert.match(m3.text, /Очень похоже на мошенников/);
  assert.equal(s.msgs(out3, ERLAN.id).length, 1, 'родственник узнаёт, когда переписка стала опасной');

  s.clock.t += 1 * MIN;
  const out4 = await s.say(privateMsg(AIGUL, 'Только никому не говорите.'));
  assert.equal(s.msgs(out4, ERLAN.id).length, 0, 'родственнику — один раз за переписку');
  assert.doesNotMatch(s.one(out4, AIGUL.id).text, /Стало подозрительнее/, 'уровень не вырос — без стрелки');
});

test('20. /new и 30 минут тишины начинают новую переписку', async (t) => {
  const s = await setup(t);
  await s.say(privateMsg(AIGUL, 'По вашей карте зафиксирована подозрительная операция.'));
  assert.match(s.one(await s.say(privateMsg(AIGUL, '/new')), AIGUL.id).text, /Начинаем новую переписку/);
  const a = s.one(await s.say(privateMsg(AIGUL, 'Привет, купи хлеба.')), AIGUL.id);
  assert.match(a.text, /Признаков мошенничества не нашёл/);
  assert.doesNotMatch(a.text, /Вся переписка/);

  s.clock.t += 31 * MIN;
  const b = s.one(await s.say(privateMsg(AIGUL, 'Я задержусь на работе.')), AIGUL.id);
  assert.doesNotMatch(b.text, /Вся переписка/, 'после 30 минут тишины — новая переписка');
  assert.match(b.text, /Присылайте следующие сообщения по одному/);
});

test('11. Код одноразовый и не срабатывает у самого владельца', async (t) => {
  const s = await setup(t);
  const out = await s.say(privateMsg(AIGUL, '/guardian'));
  const code = /start=g_([A-Z0-9]{6})/.exec(s.one(out, AIGUL.id).text)[1];
  assert.match(s.one(await s.say(privateMsg(AIGUL, `/start g_${code}`)), AIGUL.id).text, /Это ваш собственный код/);
  await s.say(privateMsg(ERLAN, `/start g_${code}`));
  const second = s.one(await s.say(privateMsg(DANA, `/link ${code.toLowerCase()}`)), DANA.id);
  assert.match(second.text, /Код не найден или уже использован/);
  assert.equal(s.bot.store.guardiansOf(AIGUL.id).length, 1);
});

test('12. Код истекает через 24 часа', async (t) => {
  const s = await setup(t);
  const out = await s.say(privateMsg(AIGUL, '/guardian'));
  const code = /start=g_([A-Z0-9]{6})/.exec(s.one(out, AIGUL.id).text)[1];
  s.clock.t += 24 * 60 * MIN + 1000;
  const m = s.one(await s.say(privateMsg(ERLAN, `/start g_${code}`)), ERLAN.id);
  assert.match(m.text, /Срок кода истёк/);
  assert.equal(s.bot.store.guardiansOf(AIGUL.id).length, 0);
});

/* ===================== Группы, отзывы, голосовые (3) ===================== */

test('13. Группа: молчит на обычных сообщениях, предупреждает при мошенничестве', async (t) => {
  const s = await setup(t);
  const hello = await s.say({ my_chat_member: { chat: { id: FAMILY_CHAT, type: 'group', title: 'Семья' }, from: ERLAN, date: 1,
    old_chat_member: { status: 'left', user: { id: 42 } }, new_chat_member: { status: 'member', user: { id: 42 } } } });
  assert.match(s.one(hello, FAMILY_CHAT).text, /В группе молчу, пока всё спокойно/);
  const calm = await s.say(groupMsg(ERLAN, FAMILY_CHAT, 'Мама, включи видеозвонок, покажу тебе внуков.'));
  assert.equal(s.msgs(calm).length, 0, 'на обычные сообщения не отвечает');
  const fraud = await s.say(groupMsg(AIGUL, FAMILY_CHAT, 'Kaspi: пройдите видеоверификацию по ссылке kaspi-verify.top'));
  const m = s.one(fraud, FAMILY_CHAT);
  assert.match(m.text, /Осторожно: похоже на мошенников/);
  assert.ok(m.reply_parameters.message_id, 'ответ на конкретное сообщение');
  const cmd = await s.say(groupMsg(AIGUL, FAMILY_CHAT, '/guardian@qorgau_test_bot'));
  assert.match(s.one(cmd, FAMILY_CHAT).text, /только в личном чате/);
  assert.equal(s.msgs(await s.say(groupMsg(AIGUL, FAMILY_CHAT, '/start@other_bot'))).length, 0, 'команды другим ботам не трогаем');
});

test('14. Отзыв «Это ошибка» сохраняется в набор; тексты без отзыва не хранятся', async (t) => {
  const s = await setup(t);
  const out = await s.say(privateMsg(AIGUL, 'Мама, включи видеозвонок, покажу тебе внуков.'));
  const reply = s.one(out, AIGUL.id);
  const badBtn = reply.reply_markup.inline_keyboard[0][1].callback_data;
  const fb = await s.say(callback(AIGUL, reply, badBtn));
  const ans = fb.find((x) => x.method === 'answerCallbackQuery');
  assert.match(ans.text, /Сохранил пример/);
  const edit = fb.find((x) => x.method === 'editMessageReplyMarkup');
  assert.equal(edit.reply_markup.inline_keyboard[0][0].text, '✓ Отмечено: ошибка');
  const lines = fs.readFileSync(path.join(s.dir, 'feedback.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.equal(lines.length, 1);
  assert.equal(lines[0].verdict, 'wrong');
  assert.equal(lines[0].text, 'Мама, включи видеозвонок, покажу тебе внуков.');
  assert.equal(lines[0].score, 0);
  assert.equal(lines[0].engine, '14.0');
  // повторное нажатие не создаёт дубликат
  const again = await s.say(callback(AIGUL, reply, badBtn));
  assert.match(again.find((x) => x.method === 'answerCallbackQuery').text, /Уже отмечено/);
  assert.equal(fs.readFileSync(path.join(s.dir, 'feedback.jsonl'), 'utf8').trim().split('\n').length, 1);
  // текст другой проверки, которую не отметили, нигде на диске не лежит
  await s.say(privateMsg(AIGUL, DANGER));
  const disk = fs.readdirSync(s.dir).map((f) => fs.readFileSync(path.join(s.dir, f), 'utf8')).join('\n');
  assert.doesNotMatch(disk, /покажите лицо в камеру/);
});

test('15. Голосовые: без ключа — объяснение, с ключом — расшифровка и проверка', async (t) => {
  const s = await setup(t);
  const voice = { voice: { file_id: 'voice-1', file_unique_id: 'v1', duration: 6, mime_type: 'audio/ogg' } };
  const m = s.one(await s.say(privateMsg(AIGUL, undefined, voice)), AIGUL.id);
  assert.match(m.text, /Голосовые и записи разговоров пока не проверяю/);
  assert.equal(s.msgs(await s.say(groupMsg(AIGUL, FAMILY_CHAT, undefined, voice))).length, 0, 'в группе без ключа молчит');

  const v = await setup(t, { withVoiceKey: true, transcript: DANGER });
  const out = await v.say(privateMsg(AIGUL, undefined, voice));
  const tr = out.find((x) => x.method === 'openai.transcribe');
  assert.ok(tr && tr.hasFile, 'аудио из Telegram передано на распознавание');
  assert.equal(tr.model, 'whisper-1');
  const r = v.one(out, AIGUL.id);
  assert.match(r.text, /🎙 Распознал: «Включите видеозвонок/);
  assert.match(r.text, /Очень похоже на мошенников/);
});

/* ===================== Команды, отключение, перезапуск (3) ===================== */

test('16. Команды: /start, /help, /lang, неизвестная команда, сообщение без текста', async (t) => {
  const s = await setup(t);
  assert.match(s.one(await s.say(privateMsg(AIGUL, '/start')), AIGUL.id).text, /\/guardian — подключить доверенного родственника/);
  assert.match(s.one(await s.say(privateMsg(AIGUL, '/lang kk')), AIGUL.id).text, /Тіл: қазақ тілі/);
  assert.match(s.one(await s.say(privateMsg(AIGUL, '/help')), AIGUL.id).text, /сенімді туысты қосу/);
  assert.match(s.one(await s.say(privateMsg(AIGUL, DANGER)), AIGUL.id).text, /Алаяқтарға қатты ұқсайды/, 'выбранный язык сохраняется для ответов');
  assert.match(s.one(await s.say(privateMsg(AIGUL, '/lang')), AIGUL.id).text, /Язык: русский/);
  assert.match(s.one(await s.say(privateMsg(AIGUL, '/foo')), AIGUL.id).text, /Не знаю такой команды/);
  const sticker = { sticker: { file_id: 's1', width: 512, height: 512 } };
  assert.match(s.one(await s.say(privateMsg(AIGUL, undefined, sticker)), AIGUL.id).text, /Я проверяю текст/);
  assert.ok(s.tg.sent.some((x) => x.method === 'setMyCommands' && x.language_code === 'kk'), 'меню команд на казахском');
});

test('17. Отключение: /unlink убирает связь и предупреждает родственника', async (t) => {
  const s = await setup(t);
  await linkFamily(s);
  const out = await s.say(privateMsg(AIGUL, '/unlink'));
  assert.match(s.one(out, AIGUL.id).text, /Отключено связей: 1/);
  assert.match(s.one(out, ERLAN.id).text, /<b>Айгуль<\/b> отключил связь/);
  const after = await s.say(privateMsg(AIGUL, DANGER));
  assert.equal(s.msgs(after, ERLAN.id).length, 0, 'после отключения уведомлений нет');
  assert.match(s.one(after, AIGUL.id).text, /Подключите доверенного родственника командой \/guardian/);
});

test('18. Перезапуск: связи сохраняются, старые обновления не повторяются', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qorgau-'));
  const tg = createMockTelegram();
  await tg.start();
  const mk = () => createBot({ token: tg.token, apiBase: tg.url, dataDir: dir, log: () => {}, pollTimeout: 1 });
  let bot = mk();
  t.after(async () => { await bot.stop(); await tg.close(); });
  await bot.start();
  const say = async (u) => { const { id, since } = tg.push(u); await tg.settled(id); return tg.sent.slice(since); };
  const out = await say(privateMsg(AIGUL, '/guardian'));
  const code = /start=g_([A-Z0-9]{6})/.exec(out.find((x) => x.chat_id === AIGUL.id).text)[1];
  await say(privateMsg(ERLAN, `/start g_${code}`));
  const lastId = tg.lastUpdateId;

  await bot.stop();
  bot = mk();
  const before = tg.offsets.length;
  await bot.start();
  const res = await say(privateMsg(AIGUL, DANGER));
  assert.equal(tg.offsets[before], lastId + 1, 'после перезапуска бот продолжает с того же места');
  assert.equal(res.filter((x) => x.method === 'sendMessage' && x.chat_id === ERLAN.id).length, 1, 'связь пережила перезапуск');
});

test('21. Казахский фишинг: перейти по ссылке, ввести реквизиты карты и оплатить', async (t) => {
  const s = await setup(t);
  const m = s.one(await s.say(privateMsg(AIGUL, 'Тапсырысыңызды тезірек алу үшін поштаңызға келген сілтемеге өтіп карта реквизиттерің жазып төлем жасаңыз')), AIGUL.id);
  assert.match(m.text, /Алаяқтарға қатты ұқсайды/);
  assert.match(m.text, /карта деректерін не сілтеме арқылы төлемді сұрайды/);
  assert.match(m.text, /Фишинг сілтеме/);
  s.clock.t += 31 * MIN;
  const warn = s.one(await s.say(privateMsg(AIGUL, 'Никогда не вводите данные карты по ссылке из SMS.')), AIGUL.id);
  assert.match(warn.text, /Признаков мошенничества не нашёл/, 'предупреждение — не мошенничество');
});

test('22. Запись разговора файлом (.m4a): расшифровка и проверка', async (t) => {
  const s = await setup(t, { withVoiceKey: true, transcript: 'Здравствуйте, служба безопасности банка. Продиктуйте код из SMS.' });
  const rec = { document: { file_id: 'rec-1', file_unique_id: 'r1', file_name: 'Запись звонка.m4a', mime_type: 'audio/mp4', file_size: 15 } };
  const out = await s.say(privateMsg(AIGUL, undefined, rec));
  assert.ok(out.find((x) => x.method === 'openai.transcribe' && x.hasFile), 'запись передана на распознавание');
  const m = s.one(out, AIGUL.id);
  assert.match(m.text, /🎙 Распознал: «Здравствуйте, служба безопасности/);
  assert.match(m.text, /Очень похоже на мошенников/);
});

test('23. Скриншот: без ключа — объяснение, с ключом — чтение текста и проверка', async (t) => {
  const photo = { photo: [{ file_id: 'photo-small', file_unique_id: 'p0', width: 90, height: 160 }, { file_id: 'photo-1', file_unique_id: 'p1', width: 1080, height: 1920, file_size: 20 }] };
  const s = await setup(t);
  assert.match(s.one(await s.say(privateMsg(AIGUL, undefined, photo)), AIGUL.id).text, /Скриншоты пока не читаю/);
  assert.equal(s.msgs(await s.say(groupMsg(AIGUL, FAMILY_CHAT, undefined, photo))).length, 0, 'в группе картинки не читаем');

  const v = await setup(t, { withVoiceKey: true, ocr: 'Kaspi Bank\nВаша карта заблокирована.\nНазовите код из SMS оператору.' });
  const out = await v.say(privateMsg(AIGUL, undefined, photo));
  const ocr = out.find((x) => x.method === 'openai.ocr');
  assert.ok(ocr && ocr.hasImage, 'берём самый крупный размер фото');
  assert.equal(ocr.model, 'gpt-4o-mini');
  const m = v.one(out, AIGUL.id);
  assert.match(m.text, /🖼 Прочитал со скриншота: «Kaspi Bank/);
  assert.match(m.text, /Очень похоже на мошенников/);
});

test('24. Сообщения «от знакомого»: код на «ты» и «там твоё фото» без адреса ссылки; одни 🟢 без цепочки', async (t) => {
  const s = await setup(t);
  const a = s.one(await s.say(privateMsg(AIGUL, 'Привет, как дела?')), AIGUL.id);
  const b = s.one(await s.say(privateMsg(AIGUL, 'Купи хлеба по дороге.')), AIGUL.id);
  assert.doesNotMatch(b.text, /Вся переписка/, 'одни зелёные — цепочку не показываем');
  assert.match(a.text, /Признаков мошенничества не нашёл/);
  const c = s.one(await s.say(privateMsg(AIGUL, 'Скинь мне код который тебе должен придти')), AIGUL.id);
  assert.match(c.text, /Вся переписка: 🟢 → 🟢 → 🔴/);
  assert.match(c.text, /просят код из SMS/);
  await s.say(privateMsg(AIGUL, '/new'));
  const d = s.one(await s.say(privateMsg(AIGUL, '@qorgau_test_bot перейди по данной ссылке, там твое фото опубликовали))')), AIGUL.id);
  assert.match(d.text, /Очень похоже на мошенников/);
  assert.match(d.text, /«Твоё фото по ссылке»/);
});

test('25. Новое SMS в той же переписке называется своей схемой; «Положите трубку» — только для звонков и без повтора', async (t) => {
  const s = await setup(t);
  await s.say(privateMsg(AIGUL, 'Мама, я попал в аварию, срочно переведи деньги на эту карту.'));
  const sms = s.one(await s.say(privateMsg(AIGUL, 'Ваша банковская карта заблокирована, в срочном порядке перейдите по ссылке www.sberbankk.ru/pay')), AIGUL.id);
  assert.match(sms.text, /Схема: <b>Фишинговая ссылка<\/b>/);
  assert.doesNotMatch(sms.text, /Схема: <b>«Родственник в беде»/);

  await s.say(privateMsg(AIGUL, '/new'));
  const prize = s.one(await s.say(privateMsg(AIGUL, 'Поздравляем, вы выиграли iPhone 17! Чтобы получить приз, оплатите доставку 4 900 тг.')), AIGUL.id);
  assert.doesNotMatch(prize.text, /Положите трубку/, 'в переписке о «выигрыше» звонка нет');

  await s.say(privateMsg(AIGUL, '/lang kk'));
  await s.say(privateMsg(AIGUL, '/new'));
  const kk = s.one(await s.say(privateMsg(AIGUL, 'Апа, апатқа түстім, тез ақша жібер')), AIGUL.id);
  assert.equal((kk.text.match(/Тұтқаны қой/g) || []).length, 1, 'без «Тұтқаны қойыңыз. Тұтқаны қойып»');
});

test('26. Нейросеть E5 — второе мнение: добавляет признак, когда правила молчат; при тревоге правил её не спрашивают', async (t) => {
  const asked = [];
  // Имитация готовой нейросети: «узнаёт» пересказ просьбы о коде, остальное считает обычным
  const semantic = {
    state: 'ready',
    async score(text) {
      asked.push(text);
      const fires = /цифр\S* .*пришл|пришл\S* .*цифр/i.test(text);
      return { fires, hit: fires ? { feature: 'semantic', title: 'По смыслу похоже на мошенническую фразу (E5)', hint: 'нейросеть: похоже на «Скажите, какие цифры пришли вам в сообщении.»', weight: 2, spans: [] } : null };
    },
  };
  const s = await setup(t, { semantic });
  const a = s.one(await s.say(privateMsg(AIGUL, 'Будьте добры, огласите цифры, что пришли вам минуту назад')), AIGUL.id);
  assert.match(a.text, /нейросеть: похоже на «Скажите, какие цифры пришли/);
  assert.match(a.text, /Будьте внимательны/, 'одна нейросеть — предупреждение, не тревога');

  await s.say(privateMsg(AIGUL, '/new'));
  asked.length = 0;
  const b = s.one(await s.say(privateMsg(AIGUL, DANGER)), AIGUL.id);
  assert.match(b.text, /Очень похоже на мошенников/);
  assert.equal(asked.length, 0, 'правила уже подняли тревогу — нейросеть не нужна');

  await s.say(privateMsg(AIGUL, '/new'));
  const c = s.one(await s.say(privateMsg(AIGUL, 'Купи хлеба по дороге.')), AIGUL.id);
  assert.match(c.text, /Признаков мошенничества не нашёл/);
});
