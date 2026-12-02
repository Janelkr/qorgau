'use strict';
/* Нейросеть E5 для бота: тот же модуль, что на сайте (../semantic.js), и та же база фраз (../tests.js).
   Модель скачивается один раз в models/transformers и дальше работает без интернета, бесплатно.
   Библиотека @huggingface/transformers необязательная: если её нет (npm install не запускали),
   бот работает только на правилах. */

const path = require('path');
const Semantic = require('../semantic.js');
const { CALLS } = require('../tests.js');

const CACHE_DIR = path.join(__dirname, '..', 'models', 'transformers');

function libraryInstalled() {
  try { require.resolve('@huggingface/transformers'); return true; } catch { return false; }
}

/** Запускает загрузку модели в фоне и сразу возвращает модуль; пока модель грузится, state === 'loading'.
    null — библиотека не установлена. */
function createSemantic({ log = () => {}, cacheDir = CACHE_DIR, embed } = {}) {
  if (!embed && !libraryInstalled()) { log('semantic_off', { reason: 'нет @huggingface/transformers — выполните npm install' }); return null; }
  const started = Date.now();
  const bank = CALLS.map((c) => ({ text: c.text, label: c.label }));
  Semantic.load(bank, { cacheDir, embed, importLib: () => import('@huggingface/transformers') }).then(() => {
    if (Semantic.state === 'ready') log('semantic_ready', { refs: Semantic.refs.length, threshold: Number(Semantic.threshold.toFixed(3)), ms: Date.now() - started });
    else log('semantic_failed', { error: Semantic.error });
  });
  return Semantic;
}

module.exports = { createSemantic };
