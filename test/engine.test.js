'use strict';
/* Метрики движка на учебном наборе — те же числа, что в README и на тест-стенде сайта.
   Если правило меняется и число сдвигается, тест подскажет, что README пора обновить. */

const { test } = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../engine.js');
const T = require('../tests.js');
const A = require('../attack.js');
const V = require('./variants.js');

const run = (list, mode) => list.map((c) => ({ c, r: Q.analyze(c.text, { mode }) }));
const count = (rows, label, alarm) => rows.filter((x) => x.c.label === label && x.r.alarm === alarm).length;

test('Учебный набор: биометрия 10/10, 0/7 ложных', () => {
  const bio = run(T.CALLS.filter((c) => c.set === 'bio_new'), 'call');
  assert.equal(count(bio, 'fraud', true), 10);
  assert.equal(count(bio, 'normal', true), 0);
});

test('Учебный набор: звонки 57/57, 0/42 ложных; SMS 18/18, 0 ложных', () => {
  const calls = run(T.CALLS, 'call');
  assert.equal(count(calls, 'fraud', true), 57);
  assert.equal(calls.filter((x) => x.c.label === 'fraud').length, 57);
  assert.equal(count(calls, 'normal', true), 0);
  assert.equal(calls.filter((x) => x.c.label === 'normal').length, 42);
  const sms = run(T.SMS, 'sms');
  assert.equal(count(sms, 'fraud', true), 18);
  assert.equal(count(sms, 'normal', true), 0);
});

test('Генератор атак: устойчивость правил не ниже 83%', () => {
  const seeds = T.CALLS.filter((c) => c.label === 'fraud').map((c) => ({ text: c.text, mode: 'call' }));
  const res = A.run(Q, seeds, { perSeed: 2, seed: 12 });
  assert.ok(res.robustness >= 0.82, `устойчивость ${Math.round(res.robustness * 100)}%`);
});

test('Пример со слайда: 5 из 10, биометрия + секретность', () => {
  const r = Q.analyze('Включите видеозвонок и покажите лицо в камеру. Никому об этом не говорите.', { mode: 'call' });
  assert.equal(r.score, 5);
  assert.deepEqual(r.hits.map((h) => h.feature), ['biometric', 'secrecy']);
});

test('docs/RULES.md совпадает с движком (npm run docs)', () => {
  const fs = require('fs');
  const path = require('path');
  const { build } = require('../docs/build-rules.js');
  assert.equal(fs.readFileSync(path.join(__dirname, '..', 'docs', 'RULES.md'), 'utf8'), build(), 'правила изменились — выполните npm run docs');
});

test('Вариации: каждая просьба мошенника разными словами (RU/KZ, на «вы» и на «ты») — тревога; похожие обычные фразы — нет', () => {
  for (const [scheme, list] of Object.entries(V.FRAUD)) {
    for (const text of list) {
      const r = Q.analyze(text);
      if (V.WARN_ONLY.has(scheme)) assert.notEqual(r.level, 'none', `${scheme}: «${text}» — нет даже предупреждения`);
      else assert.ok(r.alarm, `${scheme}: «${text}» — нет тревоги (${r.level})`);
    }
  }
  for (const text of V.NORMAL) assert.ok(!Q.analyze(text).alarm, `ложная тревога: «${text}»`);
});
