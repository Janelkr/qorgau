'use strict';
/* Модуль нейросети E5 (semantic.js) без скачивания модели: вместо нейросети — простые векторы
   из буквенных триграмм. Проверяется логика вокруг модели: поиск ближайших фраз, самокалибровка порога
   и то, что бот без библиотеки остаётся на правилах. Настоящая модель проверяется вручную (см. README). */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const Semantic = require('../semantic.js');

// Триграммы → 256 «корзин» → единичный вектор. Похожие по буквам фразы получают близкие векторы.
function trigramEmbed(texts) {
  return texts.map((t) => {
    const v = new Array(256).fill(0); const s = ` ${t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '')} `;
    for (let i = 0; i < s.length - 2; i++) { let h = 0; for (const ch of s.slice(i, i + 3)) h = (h * 31 + ch.codePointAt(0)) % 256; v[h] += 1; }
    const n = Math.hypot(...v) || 1; return v.map((x) => x / n);
  });
}

const BANK = [
  { text: 'Продиктуйте код из SMS, который вам пришёл', label: 'fraud' },
  { text: 'Назовите цифры из сообщения от банка', label: 'fraud' },
  { text: 'Переведите деньги на безопасный счёт', label: 'fraud' },
  { text: 'Купи хлеба и молока по дороге домой', label: 'normal' },
  { text: 'Вечером созвонимся по видео с бабушкой', label: 'normal' },
  { text: 'Не забудь оплатить интернет до конца месяца', label: 'normal' },
];

test('E5: самокалибровка порога и сравнение с ближайшими фразами', async () => {
  await Semantic.load(BANK, { embed: async (texts) => trigramEmbed(texts) });
  assert.equal(Semantic.state, 'ready');
  assert.ok(Semantic.threshold > 0, 'порог выше самого «подозрительного» обычного примера');
  assert.equal(Semantic.refs.length, BANK.length + 14, 'база = фразы набора + встроенные примеры');

  const fraud = await Semantic.score('Продиктуйте мне код из SMS, что пришёл вам');
  assert.ok(fraud.margin > 0, 'пересказ ближе к мошенническим фразам');
  assert.equal(fraud.nearestFraud, 'Продиктуйте код из SMS, который вам пришёл');

  const normal = await Semantic.score('Купи хлеба по дороге домой');
  assert.ok(normal.margin < 0, 'обычная фраза ближе к обычным');
  assert.equal(normal.hit, null);
});

test('E5: без библиотеки @huggingface/transformers бот работает на правилах', () => {
  const { createSemantic } = require('../bot/semantic.js');
  const events = [];
  let hasLib = true;
  try { require.resolve('@huggingface/transformers'); } catch { hasLib = false; }
  if (hasLib) return; // библиотека установлена — проверять нечего (в CI её нет)
  assert.equal(createSemantic({ log: (e) => events.push(e) }), null);
  assert.deepEqual(events, ['semantic_off']);
});
