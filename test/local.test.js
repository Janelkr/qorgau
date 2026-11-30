'use strict';
/* Бесплатное распознавание на компьютере (bot/local.js).
   Чистка текста Tesseract проверяется всегда; настоящие whisper.cpp и Tesseract — только если установлены
   (в CI их нет, там эти проверки пропускаются). */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { tidyOcr, findBin, createLocalTranscriber, createLocalImageReader } = require('../bot/local.js');
const Q = require('../engine.js');

test('Текст со скриншота: переносы внутри «пузыря» склеиваются, время и мусор убираются', () => {
  const raw = 'Ув. Клиент, Ваша банковская карта\nзаблокирована. Перейдите по ссылке\n\n18:10\n\n|  Сообщение  @\n\nСкинь мне код который\nтебе придёт\n';
  assert.equal(tidyOcr(raw), 'Ув. Клиент, Ваша банковская карта заблокирована. Перейдите по ссылке\nСообщение\nСкинь мне код который тебе придёт');
});

test('Нет программ или моделей — распознавание выключено, а не падает', () => {
  const none = path.join(os.tmpdir(), 'qorgau-нет-такого-файла');
  assert.equal(findBin(['qorgau-no-such-program']), null);
  assert.equal(createLocalTranscriber({ model: none }), null);
  assert.equal(createLocalImageReader({ tessdataDir: none }), null);
});

const reader = createLocalImageReader();
test('Tesseract читает скриншот на русском и казахском', { skip: !reader || !findBin(['ffmpeg']) ? 'Tesseract или ffmpeg не установлены' : false }, async () => {
  // Картинку с текстом рисуем без внешних файлов: SVG → PNG через ffmpeg недоступен, поэтому проверяем на готовом PNG из rsvg/qlmanage, если есть
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qorgau-ocr-'));
  try {
    const html = path.join(dir, 'shot.html');
    fs.writeFileSync(html, '<html><head><meta charset="utf-8"></head><body style="font:30px Arial;padding:20px;width:900px">Назовите код из SMS оператору.<br><br>Сілтемеге өтіп карта реквизиттерін жазыңыз.</body></html>');
    try { execFileSync('qlmanage', ['-t', '-s', '1000', '-o', dir, html], { stdio: 'ignore' }); } catch { return; } // не macOS — пропускаем
    const png = path.join(dir, 'shot.html.png');
    if (!fs.existsSync(png)) return;
    const text = await reader(fs.readFileSync(png), { mime: 'image/png' });
    assert.match(text, /Назовите код/);
    assert.match(text, /реквизиттерін/);
    assert.equal(Q.analyze(text, { mode: 'call' }).level, 'high');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
